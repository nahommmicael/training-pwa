import { workingEntry, feedbackOf } from '../../engine/setDetails';
import { toDisplayWeight, type MassUnit } from '../../engine/weightUnits';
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
import {
  computeCardioRecoveryPenalty,
  summarizeCardioLogs,
  type LoggedCardioEntry,
} from '../../engine/cardio';
import { formatWeight } from '../../engine/progression';
import {
  within,
  spanDays,
  summarize,
  chestSection,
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
export function dateLabel(day: number, lang: 'de' | 'en' = 'de') {
  return new Date(day * 86400000).toLocaleDateString(lang === 'en' ? 'en-US' : 'de-DE', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  });
}
export const localDay = (ts: number) => dayNumber(toLocalDateKey(new Date(ts)));
function region(id: MuscleGroup): Region | undefined {
  return id === 'chest_upper' ? 'chest' : Object.hasOwn(regions, id) ? id : undefined;
}

/** Besten Arbeitssatz einer Einheit wählen: bei assisted die niedrigste Hilfe, sonst das höchste Gewicht (Tie-Break mehr Reps). */
export function bestWorkingSet(
  entry: WorkoutLog['entries'][number],
  exercise?: Exercise,
): WorkoutLog['entries'][number]['sets'][number] | undefined {
  const sets = workingEntry(entry).sets;
  if (sets.length === 0) return undefined;
  if (exercise?.weightUnit === 'assisted') {
    return sets.reduce((best, s) => (s.weightKg < best.weightKg ? s : best), sets[0]);
  }
  return sets.reduce((best, s) => {
    if (s.weightKg > best.weightKg) return s;
    if (s.weightKg === best.weightKg && s.reps > best.reps) return s;
    return best;
  }, sets[0]);
}

export type RegionReadiness = {
  /** 0–100, 100 = vollständig erholt */
  readiness: number;
  lastLoadHours: number | null;
};

/**
 * Lokale Muskel-Readiness (0–100 %): Basis aus Stunden seit letzter Belastung
 * (36-h-Halbwertszeit), minus moderatem 7-Tage-Volumen (eff. Sätze) und minus
 * 12–24 h Ermüdung, wenn die letzte Belastung `limit`-Sätze enthielt.
 */
export function muscleReadiness(
  logs: WorkoutLog[],
  exercises: Map<string, Exercise>,
  nowMs: number = Date.now(),
  bodyForm?: 'male' | 'female' | 'neutral',
): Record<Region, RegionReadiness> {
  const recoveryTau = bodyForm === 'female' ? 26 : bodyForm === 'neutral' ? 28 : 30;
  const HOUR = 3_600_000;
  const state = new Map<string, {
    lastTs: number;
    eff7d: number;
    limit24: number;
    total24: number;
  }>();

  const cardioRecent: Array<{ entry: LoggedCardioEntry; ageHours: number }> = [];
  for (const log of [...logs].sort((a, b) => b.finishedAt - a.finishedAt)) {
    const ageHours = (nowMs - log.finishedAt) / HOUR;
    const in24 = ageHours >= 0 && ageHours <= 24;
    const in7d = ageHours >= 0 && ageHours <= 168;
    if (ageHours >= 0 && ageHours <= 48 && log.cardioEntries?.length) {
      for (const ce of log.cardioEntries) {
        cardioRecent.push({ entry: ce, ageHours });
      }
    }
    for (const entry of log.entries.map(workingEntry)) {
      if (!entry.sets.length) continue;
      const ex = exercises.get(entry.exerciseId);
      const main = ex ? region(ex.primaryMuscle) : undefined;
      const secondary = Array.from(
        new Set((ex?.secondaryMuscles ?? []).map(region)),
      ).filter((r): r is Region => !!r && r !== main);

      const targets: Array<{ id: Region; weight: number }> = [];
      if (main) targets.push({ id: main, weight: 1 });
      for (const r of secondary) targets.push({ id: r, weight: 0.5 });

      for (const { id, weight } of targets) {
        const cur = state.get(id) ?? { lastTs: -Infinity, eff7d: 0, limit24: 0, total24: 0 };
        if (in7d) cur.eff7d += entry.sets.length * weight;
        if (in24) {
          const limitSets = entry.sets.filter((s) => feedbackOf(s) === 'limit').length;
          cur.limit24 += limitSets * weight;
          cur.total24 += entry.sets.length * weight;
        }
        if (log.finishedAt > cur.lastTs) cur.lastTs = log.finishedAt;
        state.set(id, cur);
      }
    }
  }

  const cardioPenalty = computeCardioRecoveryPenalty(cardioRecent);
  const out = {} as Record<Region, RegionReadiness>;
  for (const r of Object.keys(regions) as Region[]) {
    const s = state.get(r);
    const cPen = cardioPenalty[r] ?? 0;
    if (!s || !Number.isFinite(s.lastTs)) {
      const cardioOnlyHours = cardioRecent
        .filter((item) => item.ageHours >= 0 && item.ageHours <= 48)
        .reduce((min, item) => Math.min(min, item.ageHours), Infinity);
      out[r] = {
        readiness: Math.round(Math.max(0, Math.min(100, 100 - cPen))),
        lastLoadHours: cPen > 0 && Number.isFinite(cardioOnlyHours) ? Math.round(cardioOnlyHours * 10) / 10 : null,
      };
      continue;
    }
    const hours = Math.max(0, (nowMs - s.lastTs) / HOUR);
    const limitFrac24 = s.total24 > 0 ? s.limit24 / s.total24 : 0;
    const fatigueHours = limitFrac24 > 0 ? 12 + 12 * Math.min(1, limitFrac24) : 0;
    const effectiveHours = Math.max(0, hours - fatigueHours);
    const volumePenalty = Math.min(24, s.eff7d * 2);
    const base =
      effectiveHours <= 0 ? 10 : 20 + 75 * (1 - Math.exp(-effectiveHours / recoveryTau));
    out[r] = {
      readiness: Math.round(Math.max(0, Math.min(100, base - volumePenalty - cPen))),
      lastLoadHours: Math.round(hours * 10) / 10,
    };
  }
  return out;
}

export type SymmetryResult = {
  push: number;
  pull: number;
  pushPct: number;
  pullPct: number;
  quad: number;
  ham: number;
  quadPct: number;
  hamPct: number;
  pushPullStatus: 'push' | 'pull' | null;
  quadHamStatus: 'quad' | 'ham' | null;
};

const SYMMETRY_PUSH_SET = new Set<Region>(['chest', 'front_delts', 'triceps']);
const SYMMETRY_PULL_SET = new Set<Region>([
  'lats',
  'upper_back',
  'rear_delts',
  'traps',
  'biceps',
]);
const SYMMETRY_LOWER_SET = new Set<Region>([
  'quads',
  'hamstrings',
  'glutes',
  'adductors',
  'calves',
  'lower_back',
]);

/**
 * 28-Tage-Fractional-Balance (eff. Sätze) für Push:Pull und Quad:Beinbeuger.
 * Verhindert Intra-Chain-Mehrfachzählung bei Zugübungen (z. B. Rudern über 4 Rücken-/Arm-Regionen
 * zählt als 1,5× Verbundsatz statt 2,5×) und trennt Unterkörper-Hinges (RDL/Kreuzheben)
 * sauber vom Oberkörper-Push:Pull-Verhältnis.
 */
export function symmetry(summary: Summary): SymmetryResult {
  const eff = (id: Region) =>
    summary.rows.find((r) => r.id === id)?.effectiveSets ?? 0;

  let rawPush = 0;
  let rawPull = 0;
  for (const row of summary.rows) {
    if (row.direct.length > 0) {
      for (const { entry } of row.direct) {
        const sec = entry.secondary ?? [];
        if (SYMMETRY_PUSH_SET.has(row.id)) {
          const hasPushSynergist = sec.some(
            (s) => SYMMETRY_PUSH_SET.has(s) && s !== row.id,
          );
          rawPush += entry.sets * (hasPushSynergist ? 1.5 : 1);
          if (sec.some((s) => SYMMETRY_PULL_SET.has(s))) {
            rawPull += entry.sets * 0.5;
          }
        } else if (SYMMETRY_PULL_SET.has(row.id)) {
          const hasPullSynergist = sec.some(
            (s) => SYMMETRY_PULL_SET.has(s) && s !== row.id,
          );
          rawPull += entry.sets * (hasPullSynergist ? 1.5 : 1);
          if (sec.some((s) => SYMMETRY_PUSH_SET.has(s))) {
            rawPush += entry.sets * 0.5;
          }
        } else if (!SYMMETRY_LOWER_SET.has(row.id)) {
          if (sec.some((s) => SYMMETRY_PUSH_SET.has(s))) {
            rawPush += entry.sets * 0.5;
          }
          if (sec.some((s) => SYMMETRY_PULL_SET.has(s))) {
            rawPull += entry.sets * 0.5;
          }
        }
      }
    } else if (row.sets > 0) {
      if (SYMMETRY_PUSH_SET.has(row.id)) rawPush += row.effectiveSets;
      else if (SYMMETRY_PULL_SET.has(row.id)) rawPull += row.effectiveSets;
    }
  }

  const push = Math.round(rawPush * 10) / 10;
  const pull = Math.round(rawPull * 10) / 10;
  const quad = eff('quads');
  const ham = eff('hamstrings');

  const pushPull = push + pull;
  const pushPct = pushPull ? Math.round((push / pushPull) * 100) : 0;
  const pullPct = pushPull ? 100 - pushPct : 0;

  const quadHam = quad + ham;
  const quadPct = quadHam ? Math.round((quad / quadHam) * 100) : 0;
  const hamPct = quadHam ? 100 - quadPct : 0;

  const side = (aPct: number, bPct: number): 'a' | 'b' | null =>
    aPct >= 62 ? 'a' : bPct >= 62 ? 'b' : null;

  return {
    push,
    pull,
    pushPct,
    pullPct,
    quad,
    ham,
    quadPct,
    hamPct,
    pushPullStatus:
      push + pull >= 6 ? (side(pushPct, pullPct) === 'a' ? 'push' : side(pushPct, pullPct) === 'b' ? 'pull' : null) : null,
    quadHamStatus:
      quad + ham >= 6 ? (side(quadPct, hamPct) === 'a' ? 'quad' : side(quadPct, hamPct) === 'b' ? 'ham' : null) : null,
  };
}
export function dashboardData(
  logs: WorkoutLog[],
  exercises: Map<string, Exercise>,
  today: number,
  period: Period,
  lang: 'de' | 'en' = 'de',
  massUnit: MassUnit = 'kg',
) {
  const isEn = lang === 'en';
  const sessions = logs
    .map(log => ({ ...log, entries: log.entries.map(workingEntry).filter(e => e.sets.length) }))
    .map((log) => ({
      log,
      day: localDay(log.finishedAt),
      entries: log.entries
        .filter((e) => e.sets.length)
        .map((e) => {
          const ex = exercises.get(e.exerciseId);
          // Exercise IDs are authoritative; legacy entries can carry a stale primary muscle.
          const main = ex ? region(ex.primaryMuscle) : undefined;
          const secondary = Array.from(new Set((ex?.secondaryMuscles ?? []).map(region))).filter(
            (r): r is Region => !!r && r !== main,
          );
          return { name: e.exerciseName, main, secondary, sets: e.sets.length, chestSection: main === 'chest' ? chestSection(ex?.name ?? e.exerciseName, e.exerciseId, ex?.primaryMuscle === 'chest_upper') : undefined };
        }),
    }))
    .filter((s) => s.day <= today)
    .sort((a, b) => a.log.finishedAt - b.log.finishedAt);
  const recent = within(sessions, today, period);
  const cardioSummary = summarizeCardioLogs(recent.map((r) => r.log));
  // Strict separation: Atlas volume, symmetry, and gap checks use strength entries only.
  const strengthSessions = sessions.filter((s) => s.entries.length > 0);
  const recentStrength = within(strengthSessions, today, period);
  const summary = summarize(recentStrength);
  const previous =
    period !== 'all' && strengthSessions[0]?.day <= today - 2 * period + 1
      ? summarize(within(strengthSessions, today - period, period))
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
    const lastSet = bestWorkingSet(entry, ex) ?? entry.sets[0];
    const prevSet = prevRec
      ? (bestWorkingSet(prevRec.entry, ex) ?? prevRec.entry.sets[0])
      : undefined;

    // Count consecutive sessions without e1RM or rep improvement
    let stallCount = 1;
    for (let i = hist.length - 1; i > 0; i--) {
      const cur = hist[i].entry;
      const before = hist[i - 1].entry;
      const curSet = bestWorkingSet(cur, ex) ?? cur.sets[0];
      const beforeSet = bestWorkingSet(before, ex) ?? before.sets[0];
      const improved = isAssisted
        ? curSet.weightKg < beforeSet.weightKg ||
          (curSet.weightKg === beforeSet.weightKg && curSet.reps > beforeSet.reps)
        : cur.bestE1Rm > before.bestE1Rm + 0.05 ||
          (curSet.weightKg === beforeSet.weightKg && curSet.reps > beforeSet.reps);
      if (improved) break;
      stallCount++;
    }

    let deltaLabel = isEn ? '1 entry' : '1 Wert';
    let deltaKind: LiftSummary['deltaKind'] = 'neutral';
    if (prevSet) {
      if (lastSet.weightKg === prevSet.weightKg) {
        const diffReps = lastSet.reps - prevSet.reps;
        if (diffReps > 0) {
          deltaLabel = isEn ? `+${diffReps} reps` : `+${diffReps} Wdh.`;
          deltaKind = recordIds.has(entry.exerciseId) ? 'record' : 'up';
        } else if (diffReps < 0) {
          deltaLabel = isEn ? `${diffReps} reps` : `${diffReps} Wdh.`;
          deltaKind = 'down';
        } else {
          deltaLabel = stallCount >= 3 ? `Plateau (${stallCount}×)` : isEn ? 'Steady' : 'Gleich';
          deltaKind = stallCount >= 3 ? 'plateau' : 'neutral';
        }
      } else if (lastSet.reps === prevSet.reps) {
        const diffKg = lastSet.weightKg - prevSet.weightKg;
        const better = isAssisted ? diffKg < 0 : diffKg > 0;
        deltaLabel = `${diffKg > 0 ? '+' : ''}${formatWeight(diffKg, massUnit, lang)} ${massUnit}`;
        deltaKind = better
          ? recordIds.has(entry.exerciseId)
            ? 'record'
            : 'up'
          : 'down';
      } else if (recordIds.has(entry.exerciseId)) {
        deltaLabel = isEn ? 'PR' : 'Rekord';
        deltaKind = 'record';
      } else if (stallCount >= 3) {
        deltaLabel = `Plateau (${stallCount}×)`;
        deltaKind = 'plateau';
      } else {
        deltaLabel = isEn ? 'Logged' : 'Erfasst';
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
    cardioSummary,
    lifts,
    liftDetails,
    weeks,
    totalSessions: sessions.length,
    days: spanDays(strengthSessions.length > 0 ? strengthSessions : sessions, today, period),
    trainingDays: new Set(recent.map((r) => r.day)).size,
  };
}
export function measurements(metrics: BodyMetric[], today: number, period: Period, weightRows?: Pick<BodyMetric, 'date' | 'weightKg'>[]) {
  const valid = metrics
    .filter((m) => {
      const day = dayNumber(m.date);
      return day <= today && (period === 'all' || day > today - period);
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const weight = calculateRolling7DayWeight(weightRows?.filter(row => {
    const day = dayNumber(row.date);
    return day <= today && (period === 'all' || day > today - period);
  }) ?? valid);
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

const WEEKDAY_ADVERBS_DE = [
  'Sonntags',
  'Montags',
  'Dienstags',
  'Mittwochs',
  'Donnerstags',
  'Freitags',
  'Samstags',
];
const WEEKDAY_ADVERBS_EN = [
  'Sundays',
  'Mondays',
  'Tuesdays',
  'Wednesdays',
  'Thursdays',
  'Fridays',
  'Saturdays',
];
export const REGIONS_EN: Record<Region, string> = {
  chest: 'Chest',
  lats: 'Lats',
  upper_back: 'Upper Back',
  traps: 'Traps',
  lower_back: 'Lower Back',
  front_delts: 'Front Delts',
  side_delts: 'Side Delts',
  rear_delts: 'Rear Delts',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs',
  obliques: 'Obliques',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  adductors: 'Adductors',
  calves: 'Calves',
};

export function formatTonnage(kg: number, lang: 'de' | 'en', massUnit: MassUnit = 'kg'): string {
  const locale = lang === 'en' ? 'en-US' : 'de-DE';
  if (massUnit === 'lbs') return `${Math.round(toDisplayWeight(kg, massUnit)).toLocaleString(locale)}\u00a0lbs`;
  if (kg >= 1000) {
    const tons = kg / 1000;
    const label = tons.toLocaleString(locale, {
      minimumFractionDigits: tons < 100 ? 1 : 0,
      maximumFractionDigits: tons < 100 ? 1 : 0,
    });
    return `${label}\u00a0t`;
  }
  return `${Math.round(kg).toLocaleString(locale)}\u00a0kg`;
}

export function weeklyInsightsList(input: {
  recent: Array<{ day: number; log: WorkoutLog }>;
  summary: Summary;
  goal: number;
  completedThisWeek: number;
  weekSets: number;
  period: Period;
  totalSessions: number;
  today: number;
  lang?: 'de' | 'en';
  massUnit?: MassUnit;
}): string[] {
  const { recent, summary, period, totalSessions, lang = 'de', massUnit = 'kg' } = input;
  const isEn = lang === 'en';
  const locale = isEn ? 'en-US' : 'de-DE';

  if (totalSessions === 0) {
    return [
      isEn
        ? 'After your first workout, real stats from your sessions appear here.'
        : 'Nach deiner ersten Einheit siehst du hier echte Kennzahlen aus deinem Training.',
    ];
  }
  if (recent.length === 0) {
    return [
      isEn
        ? 'No workout logged in this timeframe yet.'
        : 'In diesem Zeitraum noch keine Einheit eingetragen.',
    ];
  }

  const periodDe = period === 'all' ? 'insgesamt' : `in ${period} Tagen`;
  const periodEn = period === 'all' ? 'overall' : `in ${period} days`;
  const timed = recent.filter((r) => r.log.durationSec >= 60);
  const totalSec = timed.reduce((sum, r) => sum + r.log.durationSec, 0);
  const totalVolKg = recent.reduce((sum, r) => sum + Math.max(0, r.log.totalVolumeKg || 0), 0);
  const totalReps = recent.reduce(
    (sum, r) =>
      sum +
      r.log.entries.reduce(
        (eSum, entry) => eSum + entry.sets.reduce((sSum, s) => sSum + Math.max(0, s.reps || 0), 0),
        0,
      ),
    0,
  );
  const prSessions = recent.filter((r) => r.log.entries.some((e) => e.isPr)).length;
  const top = summary.rows[0];
  const facts: string[] = [];

  // 1. Stärkster Wochentag nach Leistung (Volumen/Einheit statt bloßer Häufigkeit)
  if (recent.length >= 6 && totalVolKg > 0) {
    const overallAvgVol = totalVolKg / recent.length;
    const byDay = Array.from({ length: 7 }, () => ({ vol: 0, n: 0 }));
    for (const r of recent) {
      const dow = new Date(r.log.finishedAt).getDay();
      byDay[dow].vol += Math.max(0, r.log.totalVolumeKg || 0);
      byDay[dow].n += 1;
    }
    let bestDow = -1;
    let bestRatio = 1.08; // mind. +8 % stärker als der eigene Schnitt
    for (let d = 0; d < 7; d++) {
      if (byDay[d].n < 2) continue;
      const ratio = byDay[d].vol / byDay[d].n / overallAvgVol;
      if (ratio > bestRatio) {
        bestRatio = ratio;
        bestDow = d;
      }
    }
    if (bestDow >= 0) {
      const pct = Math.round((bestRatio - 1) * 100);
      facts.push(
        isEn
          ? `${WEEKDAY_ADVERBS_EN[bestDow]} are your strongest sessions: +${pct} % more volume per workout.`
          : `${WEEKDAY_ADVERBS_DE[bestDow]} lieferst du am stärksten ab: +${pct} % mehr Volumen pro Einheit.`,
      );
    }
  }

  // 2. Bewegte Tonnage + Schnitt pro Training
  if (totalVolKg >= 1500) {
    const avgVol = totalVolKg / recent.length;
    const sessions = isEn
      ? (recent.length === 1 ? 'workout' : 'workouts')
      : (recent.length === 1 ? 'Einheit' : 'Einheiten');
    facts.unshift(`${formatTonnage(totalVolKg, lang, massUnit)} · ${recent.length} ${sessions} · Ø ${formatTonnage(avgVol, lang, massUnit)}`);
  }

  // 3. Trainingsdichte: kg pro Trainingsminute + Wiederholungen
  if (totalSec >= 300 && totalVolKg >= 500 && totalReps >= 30) {
    const kgPerMin = Math.round(totalVolKg / (totalSec / 60));
    if (kgPerMin >= 15) {
      facts.push(
        isEn
          ? `Averaging ${Math.round(toDisplayWeight(kgPerMin, massUnit)).toLocaleString(locale)}\u00a0${massUnit} per training minute (${totalReps.toLocaleString(locale)} reps).`
          : `Im Schnitt ${Math.round(toDisplayWeight(kgPerMin, massUnit)).toLocaleString(locale)}\u00a0${massUnit} pro Trainingsminute bewegt (${totalReps.toLocaleString(locale)}\u00a0Wdh.).`,
      );
    }
  }

  // 4. PR-Trefferquote
  if (recent.length >= 3 && prSessions >= 2) {
    facts.push(
      isEn
        ? `Hit at least one new personal record in ${prSessions} of ${recent.length} workouts.`
        : `In ${prSessions} von ${recent.length} Einheiten mindestens einen neuen Rekord aufgestellt.`,
    );
  }

  // 5. Muskel-Konzentration in Prozent
  if (summary.total >= 12 && top && top.sets >= 4) {
    const pct = Math.round((top.sets / summary.total) * 100);
    if (pct >= 12) {
      facts.push(
        isEn
          ? `${pct} % of your direct sets ${periodEn} went to ${REGIONS_EN[top.id]} (${top.sets} sets).`
          : `${pct} % deiner direkten Sätze gingen ${periodDe} in ${regions[top.id]} (${top.sets}\u00a0Sätze).`,
      );
    }
  }

  // 6. Dauer-Spannweite (nur wenn echte Spanne vorhanden)
  if (timed.length >= 4) {
    const mins = timed.map((r) => Math.max(1, Math.round(r.log.durationSec / 60)));
    const minM = Math.min(...mins);
    const maxM = Math.max(...mins);
    const avgM = Math.round(totalSec / timed.length / 60);
    if (maxM - minM >= 12) {
      facts.push(
        isEn
          ? `Shortest session: ${minM}\u00a0min, longest: ${maxM}\u00a0min (avg ${avgM}\u00a0min).`
          : `Kürzeste Einheit: ${minM}\u00a0Min., längste: ${maxM}\u00a0Min. (Schnitt ${avgM}\u00a0Min.).`,
      );
    }
  }

  if (facts.length === 0) {
    facts.push(
      isEn
        ? `${recent.length} ${recent.length === 1 ? 'workout' : 'workouts'} logged ${periodEn}.`
        : `${recent.length} ${recent.length === 1 ? 'Einheit' : 'Einheiten'} ${periodDe} dokumentiert.`,
    );
  }

  return facts;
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
  lang?: 'de' | 'en';
}): string {
  const facts = weeklyInsightsList(input);
  const offset = input.period === 'all' ? 3 : input.period === 90 ? 2 : input.period === 28 ? 1 : 0;
  return facts[(Math.abs(input.today) + offset) % facts.length];
}
