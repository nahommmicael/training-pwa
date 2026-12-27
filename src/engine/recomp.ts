import { workingEntry } from './setDetails';
import { formatDisplayWeight, type MassUnit } from './weightUnits';
import type { BodyMetric, Exercise, MuscleGroup, WorkoutLog } from '../types/training';

export interface RollingWeightPoint {
  date: string;
  rawKg: number;
  avg7dKg: number;
}

export interface VolumeBucket {
  id: string;
  label: string;
  completedSets: number;
  targetSets: number;
}

const FOCUS_BUCKETS: Array<{
  id: string;
  label: string;
  muscles: MuscleGroup[];
  targetSets: number;
}> = [
  {
    id: 'chest',
    label: 'Brust (Fokus Obere)',
    muscles: ['chest_upper', 'chest'],
    targetSets: 11,
  },
  {
    id: 'back',
    label: 'Rücken & V-Form',
    muscles: ['lats', 'upper_back'],
    targetSets: 12,
  },
  {
    id: 'shoulders',
    label: 'Schultern (3D)',
    muscles: ['side_delts', 'rear_delts', 'front_delts'],
    targetSets: 13,
  },
  {
    id: 'arms',
    label: 'Arme (Bizeps & Trizeps)',
    muscles: ['biceps', 'triceps'],
    targetSets: 12,
  },
  {
    id: 'legs_glutes',
    label: 'Beine & Gesäß',
    muscles: ['quads', 'glutes', 'hamstrings', 'adductors'],
    targetSets: 20,
  },
  {
    id: 'calves_abs',
    label: 'Waden & Bauch',
    muscles: ['calves', 'abs'],
    targetSets: 12,
  },
];

export function calculateRolling7DayWeight(metrics: Pick<BodyMetric, 'date' | 'weightKg'>[]): {
  points: RollingWeightPoint[];
  latestRawKg: number | null;
  current7dAvg: number | null;
  prev7dAvg: number | null;
  weeklyDeltaKg: number | null;
} {
  const withWeight = [...metrics]
    .filter((m) => typeof m.weightKg === 'number' && m.weightKg > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (withWeight.length === 0) {
    return {
      points: [],
      latestRawKg: null,
      current7dAvg: null,
      prev7dAvg: null,
      weeklyDeltaKg: null,
    };
  }

  // Deduplicate by date keeping latest entry per day
  const byDate = new Map<string, typeof metrics[number]>();
  for (const m of withWeight) {
    byDate.set(m.date, m);
  }
  const daily = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  const points: RollingWeightPoint[] = daily.map((entry, index) => {
    const endTs = new Date(entry.date + 'T12:00:00Z').getTime();
    const startTs = endTs - 6 * 24 * 60 * 60 * 1000;
    // Sorted, unique calendar days: only six earlier rows can be in this window.
    const windowEntries = daily.slice(Math.max(0, index - 6), index + 1).filter((d) => {
      const ts = new Date(d.date + 'T12:00:00Z').getTime();
      return ts >= startTs && ts <= endTs;
    });
    const avg =
      windowEntries.reduce((sum, w) => sum + (w.weightKg ?? 0), 0) /
      Math.max(1, windowEntries.length);

    return {
      date: entry.date,
      rawKg: entry.weightKg!,
      avg7dKg: Math.round(avg * 100) / 100,
    };
  });

  const latestPoint = points[points.length - 1];
  const latestTs = new Date(latestPoint.date + 'T12:00:00Z').getTime();
  const prevWindowEnd = latestTs - 7 * 24 * 60 * 60 * 1000;
  const prevWindowStart = prevWindowEnd - 6 * 24 * 60 * 60 * 1000;
  const prevWindowEntries = daily.filter((d) => {
    const ts = new Date(d.date + 'T12:00:00Z').getTime();
    return ts >= prevWindowStart && ts <= prevWindowEnd;
  });

  const prev7dAvg =
    prevWindowEntries.length > 0
      ? Math.round(
          (prevWindowEntries.reduce((s, w) => s + (w.weightKg ?? 0), 0) /
            prevWindowEntries.length) *
            100,
        ) / 100
      : null;

  const weeklyDeltaKg =
    prev7dAvg !== null
      ? Math.round((latestPoint.avg7dKg - prev7dAvg) * 100) / 100
      : null;

  return {
    points,
    latestRawKg: latestPoint.rawKg,
    current7dAvg: latestPoint.avg7dKg,
    prev7dAvg,
    weeklyDeltaKg,
  };
}

export function calculateWaistDelta(metrics: BodyMetric[]): {
  latestWaistCm: number | null;
  firstWaistCm: number | null;
  deltaCm: number | null;
} {
  const withWaist = [...metrics]
    .filter((m) => typeof m.waistCm === 'number' && m.waistCm > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (withWaist.length === 0) {
    return { latestWaistCm: null, firstWaistCm: null, deltaCm: null };
  }

  const first = withWaist[0].waistCm!;
  const latest = withWaist[withWaist.length - 1].waistCm!;
  return {
    latestWaistCm: latest,
    firstWaistCm: first,
    deltaCm: withWaist.length >= 2 ? Math.round((latest - first) * 10) / 10 : null,
  };
}

export function evaluateRecompStatus(params: {
  weightDeltaKg: number | null;
  waistDeltaCm: number | null;
  strengthTrendPct: number | null;
  lang?: 'de' | 'en';
  displayUnit?: MassUnit;
}): { title: string; detail: string } {
  const { weightDeltaKg, waistDeltaCm, strengthTrendPct, lang = 'de', displayUnit = 'kg' } = params;
  const isEn = lang === 'en';

  if (waistDeltaCm !== null && waistDeltaCm <= -0.5 && (strengthTrendPct ?? 0) > 0) {
    return isEn
      ? {
          title: 'Recomposition on track',
          detail:
            'Waist circumference is dropping while your strength climbs. Clear sign of losing fat and building muscle together.',
        }
      : {
          title: 'Body Recomposition auf Kurs',
          detail:
            'Dein Bauchumfang sinkt bei steigender Trainingskraft. Klares Zeichen für Fettabbau bei gleichzeitigem Muskelaufbau.',
        };
  }

  if (weightDeltaKg !== null && Math.abs(weightDeltaKg) <= 0.35 && (strengthTrendPct ?? 0) > 0) {
    return isEn
      ? {
          title: 'Steady weight, rising strength',
          detail:
            'Your 7-day weight average stays calm while working weights move up. Keep progressing cleanly.',
        }
      : {
          title: 'Stabiles Gewicht, steigende Kraft',
          detail:
            'Dein 7-Tage-Schnitt bleibt ruhig, während deine Kraftwerte steigen. Genau so sauber weitermachen.',
        };
  }

  if (weightDeltaKg !== null && weightDeltaKg > 0.6) {
    return isEn
      ? {
          title: 'Weight trend slightly up',
          detail:
            `During the first 2–4 weeks on creatine, +${formatDisplayWeight(1, displayUnit, lang)} to ${formatDisplayWeight(2, displayUnit, lang)} ${displayUnit} of water is normal. Check your waist every two weeks for context.`,
        }
      : {
          title: 'Gewichtsschnitt leicht steigend',
          detail:
            `In den ersten 2–4 Wochen mit Kreatin sind +${formatDisplayWeight(1, displayUnit, lang)} bis ${formatDisplayWeight(2, displayUnit, lang)} ${displayUnit} Wasser völlig normal. Prüfe alle zwei Wochen den Bauchumfang.`,
        };
  }

  if ((strengthTrendPct ?? 0) > 0) {
    return isEn
      ? {
          title: 'Positive strength trend',
          detail:
            'Your working weights are moving up. Add morning weight and bi-weekly waist checks for the full picture.',
        }
      : {
          title: 'Krafttrend steigt',
          detail:
            'Deine Arbeitsgewichte entwickeln sich nach oben. Ergänze Morgengewicht und alle 14 Tage den Bauchumfang für das Gesamtbild.',
        };
  }

  return isEn
    ? {
        title: 'Building your baseline',
        detail:
          'Log morning weight 3–4× a week and waist every 14 days. From week 2 onward you’ll see a clean trend.',
      }
    : {
        title: 'Ausgangswert wird aufgebaut',
        detail:
          'Trage 3–4× pro Woche dein Morgengewicht und alle 14 Tage den Bauchumfang ein. Ab Woche 2 zeigt sich der echte Trend.',
      };
}

export function calculateWeeklyMuscleVolume(
  logs: WorkoutLog[],
  exercisesMap: Map<string, Exercise>,
  nowMs: number = Date.now(),
): VolumeBucket[] {
  const sevenDaysAgo = nowMs - 7 * 24 * 60 * 60 * 1000;
  const recentLogs = logs.filter((l) => l.finishedAt >= sevenDaysAgo);

  const counts = new Map<MuscleGroup, number>();
  for (const log of recentLogs) {
    for (const entry of log.entries.map(workingEntry)) {
      const ex = exercisesMap.get(entry.exerciseId);
      const muscle = ex?.primaryMuscle ?? entry.primaryMuscle;
      const setsCount = entry.sets.length;
      counts.set(muscle, (counts.get(muscle) ?? 0) + setsCount);
    }
  }

  return FOCUS_BUCKETS.map((bucket) => {
    const completedSets = bucket.muscles.reduce(
      (sum, m) => sum + (counts.get(m) ?? 0),
      0,
    );
    return {
      id: bucket.id,
      label: bucket.label,
      completedSets,
      targetSets: bucket.targetSets,
    };
  });
}
